function getLoanList(){
  //e.preventDefault();
  //check this out
  var form = $('.loansForm');
  var action = form.attr('action');
  var formData = form.serialize();
  //console.log(formData)
  $.ajax({
    url: '/loans/viewList',
    type: 'GET',
    data: formData,
      beforeSend:function() {
        // $('#loans').html('<div id="r" class="text-center">Loading...</div>')
      },
      success:async (data)=>{
        if(data.success===true){
            $('#loans').html(data.responseHtml)
            $('#noMatch').text("")
        }   
        else{
            $('#noMatch').text(data.responseHtml)
            $('#loans').html("")
        } 
      },
      error:function(){
          console.log('error occured');
      }
  });
} 

function hideInput(id,id2){   
    $(`#${id}`).attr('disabled',true)
    $(`#${id2}`).attr('disabled',false)
    console.log($(`#${id2}`).val())
    noNegatives(id2)
    if($(`#${id2}`).val()==0){
        $(`#${id}`).attr('disabled',false)
    }
}
function noNegatives(id2){
    if($(`#${id2}`).val()<0 ){
        $(`#${id2}`).val($('#amountDue').val())
    }
}

function sameAs(){
    if($('#sameAs').val()==='on'){
        $('#payer').val($('#borrower').val())
        $('#payer').attr('readonly',true)

    }
    else{
        $('#payer').val('')
        $('#payer').attr('readonly',false)

    }
}
$('#sameAs').on('change',()=>{
    sameAs()
})

$('#payDate').val(new Date())


function changeDueBal() {
    $('#totalPaid').val($('#payAmount').val())

}